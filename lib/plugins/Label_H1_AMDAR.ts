import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { WeatherObservation } from '../types/weather_observation';
import { CoordinateUtils } from '../utils/coordinate_utils';
import { ResultFormatter } from '../utils/result_formatter';

// Flight phase codes (the same codes as the Southwest track report).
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

const HEADER = /^(ABS|SB0|EB0)(\d{3})([A-Z]{2})_(.*)$/;

// Readable layout, one line per observation: lat ddmm.m, lon dddmm.m, DDHHMM, altitude (feet),
// static air temperature (C), wind direction, wind speed (knots), phase, water vapor (ppmv,
// empty or 00000 for none), 1 when the aircraft has a humidity sensor, and on some EB0 reports
// one more field that is always 0.
const CSV_POINT =
  /^([NS]\d{4})\.(\d),([EW]\d{5})\.(\d),(\d{2})(\d{2})(\d{2}),\s?(-?\d+),\s?([-+]?\d+\.\d),(\d{3}),(\d{3}),([A-Z]{2}),(\d{5})?,([01])?,(?:0,)?$/;

/**
 * Boeing ACMS weather observation reports on H1 (AMDAR style), sent by many airlines in one of
 * two layouts:
 *
 * - readable (`ABS026AA_`, `ABS026BA_`, `EB0116AA_`, `EB0116AB_`): a comma separated header
 *   (tail, aircraft type, date, flight, origin, destination, ...) and one comma separated line
 *   per observation, the same line as the Southwest track report;
 * - compact (`ABS001DA_`, `ABS011DA_`, `SB0122BA_`, `EB0032AA_`): `<tail, 8 characters>
 *   <origin><destination><counter>` and fixed width lines: latitude and longitude in
 *   thousandths of a degree, HHMM, altitude (feet), temperature (tenths of a degree C, the last
 *   digit `-` when not sent), wind direction and speed, then 12 or 18 characters not yet known.
 *
 * Other reports with these prefixes (engine reports such as `SB0061EA_` or `EB0021CA_`) carry no
 * observation lines and are left to other plugins.
 */
export class Label_H1_AMDAR extends DecoderPlugin {
  name = 'label-h1-amdar';

  qualifiers() {
    return {
      labels: ['H1'],
      preambles: ['ABS', 'SB0', 'EB0', '#DFBABS', '#DFBSB0', '#DFBEB0'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Weather Observations');
    const nl = message.text.includes('\r\n') ? '\r\n' : '\n';
    const lines = message.text.replace(/^#DFB/, '').split(/\r?\n/);
    const header = lines[0].match(HEADER);
    if (!header) {
      return this.failUnknown(decodeResult, message.text, options);
    }
    const report = header[1];
    const rest = header[4];

    let headerParsed = false;
    if (rest.includes(',')) {
      headerParsed = this.csvHeader(decodeResult, report, rest);
    } else {
      // tail (8 characters, space padded), origin, destination, counter
      const m = rest.match(/^(.{8})([A-Z]{4})([A-Z]{4})\s*\d*\s*$/);
      if (m) {
        headerParsed = true;
        if (m[1].trim()) ResultFormatter.tail(decodeResult, m[1].trim());
        ResultFormatter.departureAirport(decodeResult, m[2]);
        ResultFormatter.arrivalAirport(decodeResult, m[3]);
        const counter = rest.slice(16).trim();
        if (counter) ResultFormatter.unknown(decodeResult, counter, nl);
      }
    }
    if (!headerParsed) {
      ResultFormatter.unknown(decodeResult, lines[0], nl);
    }

    for (const line of lines.slice(1)) {
      if (line.trim() === '' || line === ':') continue;
      const obs = parseCsvPoint(line) ?? parseCompactPoint(line);
      if (!obs) {
        ResultFormatter.unknown(decodeResult, line, nl);
        continue;
      }
      ResultFormatter.weatherObservation(decodeResult, obs.observation);
      if (obs.rest) ResultFormatter.unknown(decodeResult, obs.rest, nl);
    }

    const points = decodeResult.raw.weather_observations ?? [];
    if (points.length === 0) {
      decodeResult.remaining.text = undefined;
      return this.failUnknown(decodeResult, message.text, options);
    }
    summarize(decodeResult, points);
    this.setDecodeLevel(decodeResult, true);
    return decodeResult;
  }

  /** Reads the comma separated header; false when nothing in it was recognized. */
  private csvHeader(
    decodeResult: DecodeResult,
    report: string,
    rest: string,
  ): boolean {
    const fields = rest.split(',').map((f) => f.trim());
    const unknown: string[] = [];
    let found = 0;
    let airports = 0;
    for (const f of fields) {
      if (f === '') continue;
      if (/^[A-Z]{4}$/.test(f) && airports < 2) {
        if (airports === 0) ResultFormatter.departureAirport(decodeResult, f);
        else ResultFormatter.arrivalAirport(decodeResult, f);
        airports++;
        found++;
      } else if (
        !decodeResult.raw.tail &&
        /^(N[1-9][0-9A-Z]{1,4}|[A-Z0-9]{1,2}-[A-Z0-9]{3,5})$/.test(f)
      ) {
        ResultFormatter.tail(decodeResult, f);
        found++;
      } else if (
        !decodeResult.raw.flight_number &&
        /^(?:[A-Z]{2,3}|[A-Z]\d|\d[A-Z])\d[0-9A-Z]{0,4}$/.test(f)
      ) {
        ResultFormatter.flightNumber(decodeResult, f);
        found++;
      } else if (!decodeResult.raw.report_date && /^\d{6}$/.test(f)) {
        // ABS reports send YYMMDD, EB0 reports DDMMYY
        const date =
          report === 'ABS'
            ? `20${f.slice(0, 2)}-${f.slice(2, 4)}-${f.slice(4, 6)}`
            : `20${f.slice(4, 6)}-${f.slice(2, 4)}-${f.slice(0, 2)}`;
        ResultFormatter.raw(
          decodeResult,
          'report_date',
          'DATE',
          'Report Date',
          date,
        );
        found++;
      } else if (
        !decodeResult.raw.aircraft_type &&
        /^B7\d{2}(?:-?\d{1,3}|MAX)?/.test(f)
      ) {
        // B7378MAX, or B737N17-5261130: type, the end of the tail, a digit and YYMMDD
        const m = f.match(/^(B7\d{2}(?:MAX|\d?MAX)?)(.*)$/)!;
        ResultFormatter.raw(
          decodeResult,
          'aircraft_type',
          'ACTYPE',
          'Aircraft Type',
          m[1],
        );
        const date = m[2].match(/^(.*?)(\d{6})$/);
        if (date && !decodeResult.raw.report_date) {
          const d = date[2];
          ResultFormatter.raw(
            decodeResult,
            'report_date',
            'DATE',
            'Report Date',
            `20${d.slice(0, 2)}-${d.slice(2, 4)}-${d.slice(4, 6)}`,
          );
          if (date[1].trim()) unknown.push(date[1].trim());
        } else if (m[2].trim()) {
          unknown.push(m[2].trim());
        }
        found++;
      } else {
        unknown.push(f);
      }
    }
    if (unknown.length > 0) ResultFormatter.unknownArr(decodeResult, unknown);
    return found > 0;
  }
}

interface ParsedPoint {
  observation: WeatherObservation;
  /** what follows the known fields, when not understood */
  rest?: string;
}

function parseCsvPoint(line: string): ParsedPoint | undefined {
  const m = line.match(CSV_POINT);
  if (
    !m ||
    !(Number(m[5]) >= 1 && Number(m[5]) <= 31) ||
    Number(m[6]) > 23 ||
    Number(m[7]) > 59 ||
    Number(m[10]) > 360 ||
    Number(m[1].slice(3)) > 59 ||
    Number(m[3].slice(4)) > 59
  ) {
    return undefined;
  }
  const position = CoordinateUtils.decodeStringCoordinatesDecimalMinutes(
    `${m[1]}${m[2]}${m[3]}${m[4]}`,
  );
  if (
    !position ||
    Math.abs(position.latitude) > 90 ||
    Math.abs(position.longitude) > 180
  ) {
    return undefined;
  }
  const humidity = m[14] === '1';
  return {
    observation: {
      ...position,
      day: Number(m[5]),
      time: Number(m[6]) * 3600 + Number(m[7]) * 60,
      altitude: Number(m[8]),
      // -00.0 is sent; keep it as 0
      temperature: Number(m[9]) || 0,
      windDirection: Number(m[10]),
      windSpeed: Number(m[11]),
      phase: PHASES[m[12]] ?? m[12],
      ...(m[14] === undefined ? {} : { humiditySensor: humidity }),
      ...(humidity && Number(m[13]) > 0 ? { waterVapor: Number(m[13]) } : {}),
    },
  };
}

function parseCompactPoint(line: string): ParsedPoint | undefined {
  if (line.length < 33) return undefined;
  const lat = line.slice(0, 6);
  const lon = line.slice(6, 13);
  const time = line.slice(13, 17);
  const alt = line.slice(17, 23);
  const temp = line.slice(23, 27);
  const dir = line.slice(27, 30);
  const speed = line.slice(30, 33);
  if (
    !/^ *-?\d{1,5}$/.test(lat) ||
    !/^ *-?\d{1,6}$/.test(lon) ||
    !/^\d{4}$/.test(time) ||
    !/^ *-?\d{1,6}$/.test(alt) ||
    !/^[ +-]\d\d[\d-]$/.test(temp) ||
    !/^\d{3}$/.test(dir) ||
    !/^\d{3}$/.test(speed)
  ) {
    return undefined;
  }
  const latitude = Number(lat.trim()) / 1000;
  const longitude = Number(lon.trim()) / 1000;
  const hh = Number(time.slice(0, 2));
  const mm = Number(time.slice(2, 4));
  if (
    Math.abs(latitude) > 90 ||
    Math.abs(longitude) > 180 ||
    hh > 23 ||
    mm > 59 ||
    Number(dir) > 360
  ) {
    return undefined;
  }
  // tenths of a degree; a '-' in place of the tenths digit means whole degrees
  const sign = temp[0] === '-' ? -1 : 1;
  const tenths = temp[3] === '-' ? 0 : Number(temp[3]);
  const temperature = sign * (Number(temp.slice(1, 3)) + tenths / 10) || 0;
  const rest = line.slice(33).trim();
  return {
    observation: {
      latitude,
      longitude,
      time: hh * 3600 + mm * 60,
      altitude: Number(alt.trim()),
      temperature,
      windDirection: Number(dir),
      windSpeed: Number(speed),
    },
    ...(rest ? { rest } : {}),
  };
}

/** Sets the report's position, altitude and time from its last observation with a position. */
export function summarize(
  decodeResult: DecodeResult,
  points: WeatherObservation[],
) {
  const last = [...points]
    .reverse()
    .find((p) => p.latitude !== undefined && p.longitude !== undefined);
  if (!last) return;
  ResultFormatter.position(decodeResult, {
    latitude: last.latitude!,
    longitude: last.longitude!,
  });
  ResultFormatter.altitude(decodeResult, last.altitude);
  if (last.time !== undefined)
    ResultFormatter.timestamp(decodeResult, last.time);
}
