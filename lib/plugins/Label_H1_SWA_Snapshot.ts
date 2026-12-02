import { DateTimeUtils } from '../DateTimeUtils';
import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { ResultFormatter } from '../utils/result_formatter';

// Southwest Airlines H1 `72740` flight snapshot:
//
//   72740,8311,B737-800,261201,WN1864,KALB,KMCO,1124,SW2501
//   00.07.40,CR,1625,33999,277.5,.798,-47.5,-18.8,N4128.0,W07416.0,150120
//      0.60,FHP,AIR
//           1     2     3     4     5     6     7     8
//   SIN,-0.80 ...
//
// Line 1: report number, ship number, aircraft type, date (YYMMDD), flight,
// origin, destination, leg counter and ACMS software version (the same header
// as the track report, Label_H1_SWA_Track). Line 2: time (hh.mm.ss),
// flight phase, a field not known, altitude, calibrated airspeed, Mach,
// static and total air temperature, position (degrees and decimal minutes) and
// gross weight in pounds (SAT, TAT and Mach agree: TAT = SAT (1 + 0.2 M^2)).
// The lines after that (FHP and the numbered SIN/SOU/SRE/FEX/FRE table) are
// not known and kept as unknown. Long reports come in several blocks; the
// first one still decodes on its own.
//
// `82740` (737 MAX 8) has the same layout. `74302` (sent around takeoff and
// climb) has the same two first lines, then lines of engine figures not
// known:
//
//   74302,0948,B737-700,261201,WN0320,KDAL,KMCO,1406,SW2501
//   00.01.01,TO,0500,02240,190.7,.299,009.3,014.3,N3248.9,W09649.2,126040
//   1959,021.6
//   087.06,095.3,769.0,07194,066.6,12.0,60,078,154,09.19,126.1,000.6
// Same phase codes as the track report; keep in step with PHASES in
// Label_H1_SWA_Track.
const PHASES: Record<string, string> = {
  TO: 'Takeoff',
  IC: 'Initial Climb',
  CL: 'Climb',
  CR: 'Cruise',
  ER: 'En Route',
  DC: 'Descent',
  AP: 'Approach',
  RO: 'Rollout',
};

function coordinate(value: string): number | undefined {
  const m = value.match(/^([NSEW])(\d{2,3})(\d{2}\.\d)$/);
  if (!m || Number(m[3]) >= 60) return undefined;
  const latitude = m[1] === 'N' || m[1] === 'S';
  if (latitude !== (m[2].length === 2)) return undefined;
  const degrees = Number(m[2]) + Number(m[3]) / 60;
  if (degrees > (latitude ? 90 : 180)) return undefined;
  return m[1] === 'S' || m[1] === 'W' ? -degrees : degrees;
}

export class Label_H1_SWA_Snapshot extends DecoderPlugin {
  name = 'label-h1-swa-snapshot';

  qualifiers() {
    return {
      labels: ['H1'],
      preambles: ['72740,', '82740,', '74302,'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Flight Snapshot');
    const lines = message.text.split(/\r\n|\n|\r/);
    const head = lines[0].split(',');
    const body = (lines[1] ?? '').split(',');

    if (
      head.length !== 9 ||
      !/^\d{6}$/.test(head[3]) ||
      !/^[A-Z]{4}$/.test(head[5]) ||
      !/^[A-Z]{4}$/.test(head[6]) ||
      body.length !== 11 ||
      !/^(?:[01]\d|2[0-3])\.[0-5]\d\.[0-5]\d$/.test(body[0])
    ) {
      return this.failUnknown(decodeResult, message.text, options);
    }

    const yymmdd = head[3];
    const time = body[0].replace(/\./g, '');
    // Date.parse rolls an invalid day over (260231 would become 3 March), so
    // check that the date comes back the same.
    const [yy, mm, dd] = [0, 2, 4].map((i) => Number(yymmdd.slice(i, i + 2)));
    const check = new Date(Date.UTC(2000 + yy, mm - 1, dd));
    const validDate =
      check.getUTCFullYear() === 2000 + yy &&
      check.getUTCMonth() === mm - 1 &&
      check.getUTCDate() === dd;
    const ddmmyy = yymmdd.slice(4, 6) + yymmdd.slice(2, 4) + yymmdd.slice(0, 2);
    let epoch = NaN;
    if (validDate) {
      epoch = DateTimeUtils.convertDateTimeToEpoch(time, ddmmyy);
    }
    const latitude = coordinate(body[8]);
    const longitude = coordinate(body[9]);
    if (isNaN(epoch) || latitude === undefined || longitude === undefined) {
      return this.failUnknown(decodeResult, message.text, options);
    }

    const unknown: string[] = [];
    ResultFormatter.timestamp(decodeResult, epoch);
    unknown.push(head[0]);
    if (/^N\w+$/.test(head[1])) {
      ResultFormatter.tail(decodeResult, head[1]);
    } else if (/^\d{1,4}$/.test(head[1])) {
      ResultFormatter.raw(
        decodeResult,
        'ship_number',
        'SHIP',
        'Ship Number',
        head[1],
      );
    } else if (head[1] !== 'XXX') {
      // XXX is sent by aircraft without a ship number
      unknown.push(head[1]);
    }
    ResultFormatter.raw(
      decodeResult,
      'aircraft_type',
      'ACTYPE',
      'Aircraft Type',
      head[2],
    );
    ResultFormatter.flightNumber(decodeResult, head[4]);
    ResultFormatter.departureAirport(decodeResult, head[5]);
    ResultFormatter.arrivalAirport(decodeResult, head[6]);
    if (/^\d{1,15}$/.test(head[7])) {
      ResultFormatter.raw(
        decodeResult,
        'leg_counter',
        'LEGS',
        'Leg Counter',
        `${Number(head[7])}`,
        Number(head[7]),
      );
    } else {
      unknown.push(head[7]);
    }
    ResultFormatter.raw(
      decodeResult,
      'software_version',
      'SWVER',
      'Software Version',
      head[8],
    );

    if (PHASES[body[1]]) {
      ResultFormatter.raw(
        decodeResult,
        'flight_phase',
        'PHASE',
        'Flight Phase',
        PHASES[body[1]],
        body[1],
      );
    } else {
      unknown.push(body[1]);
    }
    unknown.push(body[2]);

    const altitude = Number(body[3]);
    if (/^-?\d+$/.test(body[3]) && altitude >= -2000 && altitude <= 60000) {
      ResultFormatter.altitude(decodeResult, altitude);
    } else {
      unknown.push(body[3]);
    }
    const cas = Number(body[4]);
    if (/^\d+(\.\d)?$/.test(body[4]) && cas < 600) {
      ResultFormatter.raw(
        decodeResult,
        'calibrated_airspeed',
        'CAS',
        'Calibrated Airspeed',
        `${cas} knots`,
        cas,
      );
    } else {
      unknown.push(body[4]);
    }
    if (/^\.\d{3}$/.test(body[5])) {
      ResultFormatter.mach(decodeResult, Number(body[5]));
    } else {
      unknown.push(body[5]);
    }
    if (
      /^[-+]?\d{1,4}\.\d$/.test(body[6]) &&
      /^[-+]?\d{1,4}\.\d$/.test(body[7]) &&
      Math.abs(Number(body[6])) <= 99 &&
      Math.abs(Number(body[7])) <= 99
    ) {
      ResultFormatter.temperature(decodeResult, String(Number(body[6])));
      ResultFormatter.totalAirTemp(decodeResult, String(Number(body[7])));
    } else {
      unknown.push(body[6], body[7]);
    }
    ResultFormatter.position(decodeResult, {
      latitude: Math.round(latitude * 1000) / 1000,
      longitude: Math.round(longitude * 1000) / 1000,
    });
    if (/^\d{5,6}$/.test(body[10])) {
      ResultFormatter.grossWeight(decodeResult, Number(body[10]));
    } else {
      unknown.push(body[10]);
    }

    ResultFormatter.unknown(decodeResult, unknown.join(','));
    const rest = lines.slice(2).join('\r\n').trim();
    if (rest) {
      ResultFormatter.unknown(decodeResult, rest, '\r\n');
    }

    this.setDecodeLevel(decodeResult, true);
    return decodeResult;
  }
}
