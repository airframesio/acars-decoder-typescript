import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { WeatherObservation } from '../types/weather_observation';
import { ResultFormatter } from '../utils/result_formatter';
import {
  plausibleTemperature,
  splitLines,
  summarize,
} from '../utils/weather_observation_utils';

function hhmmss(s: string): number | undefined {
  const m = s.match(/^(\d{2})(\d{2})(\d{2})$/);
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59 || Number(m[3]) > 59) {
    return undefined;
  }
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

function position(
  lat: number,
  lon: number,
): { latitude: number; longitude: number } | undefined {
  if (isNaN(lat) || isNaN(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return undefined;
  }
  return { latitude: lat, longitude: lon };
}

/** Latitude and longitude in ten thousandths of a degree, signed, zero padded or not. */
function e4Position(
  lat: string | undefined,
  lon: string | undefined,
): { latitude: number; longitude: number } | undefined {
  const re = /^-?\d{6,7}$/;
  if (!re.test(lat ?? '') || !re.test(lon ?? '')) return undefined;
  return position(Number(lat) / 1e4, Number(lon) / 1e4);
}

/** A static air temperature sent as whole degrees, or with tenths. */
function temperature(v: string | undefined): number | undefined {
  if (!/^-?\d{1,2}(?:\.\d)?$/.test(v ?? '')) return undefined;
  const t = Number(v) || 0;
  return plausibleTemperature(t) ? t : undefined;
}

/**
 * The wind as TRP reports send it: speed in knots, then the direction it blows from in degrees,
 * signed (-96.33 is 263.67, stored rounded as 264) and with hundredths. Undefined when either value is not plausible.
 */
export function trpWind(
  speed: string | undefined,
  direction: string | undefined,
): { windDirection: number; windSpeed: number } | undefined {
  if (
    !/^\d{1,4}\.\d\d$/.test(speed ?? '') ||
    !/^-?\d{1,4}\.\d\d$/.test(direction ?? '')
  ) {
    return undefined;
  }
  const s = Number(speed);
  const d = Number(direction);
  if (s >= 400 || Math.abs(d) > 360) return undefined;
  // 360 is north
  const dir = Math.round((d + 360) % 360) || 360;
  return { windDirection: dir, windSpeed: Math.round(s) };
}

// Widebody layout, one line per observation: latitude, longitude, altitude (feet), gross weight
// (tens of pounds), true airspeed, two values that look like turbulence (EDR), wind speed and
// direction, fuel (pounds), static air temperature, a number and a state (OFF).
const WIDE_LINE =
  /^\s*(-?\d{1,2}\.\d{4})\s*(-?\d{1,3}\.\d{4})(\d{5})(\d{5})(\d{4})(\d\.\d{3}\d\.\d{3})\s*(-?\d+\.\d\d)\s*(-?\d+\.\d\d)\s*(\d+)(-?\d{1,3})(\s+\d+\w*)$/;

/**
 * American and Alaska weather track reports on H1 (`TRP`, `TRP#`, and `A38`/`A39` with
 * `C1TRP`): the aircraft's position, flight level, true airspeed, wind and static air
 * temperature every few minutes, with values that look like turbulence data and are not
 * decoded yet.
 *
 * In the `TRP` layouts the eighth and ninth values after the time are the wind speed (knots)
 * and direction (degrees, signed: -96.33 is 263.67, stored as 264), whichever line they are on.
 *
 * - `TRP HHMMSS lat lon FL weight TAS ...` and a second line whose seventh value is the
 *   temperature;
 * - `TRP <origin> <destination> ...` then `/A1 HHMMSS lat lon FL weight TAS ...` and a second
 *   line whose fifth value is the temperature, for each point;
 * - `TRP <origin> <destination> ... HHMMSS` then one fixed width line per point (widebodies);
 * - `A38/A3xx38,1,1/C1TRP,HHMMSS,<origin>,<destination>,...` then `/C2` to `/C6` positions
 *   (lat and lon in ten thousandths, FL, weight, TAS, ...) and as many groups whose last value
 *   is the temperature;
 * - `TRP#HHMMSS#lat#lon#FL#weight#TAS#...` (Alaska): the single point layout with `#` between
 *   the values, the temperature zero padded (`009`, `-07`).
 */
export class Label_H1_TRP extends DecoderPlugin {
  name = 'label-h1-trp';

  qualifiers() {
    return {
      labels: ['H1'],
      preambles: [
        'TRP ',
        'TRP#',
        ' TRP#',
        '\r\nTRP#',
        '\nTRP#',
        '\rTRP#',
        'A38/',
        'A39/',
      ],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Weather Track Report');
    const text = message.text;
    let reportTime: number | undefined;
    if (text.startsWith('TRP ')) {
      reportTime = this.decodeTrp(decodeResult, text);
    } else if (text.trimStart().startsWith('TRP#')) {
      this.decodeHashTrp(decodeResult, text.trim());
    } else if (/^A3\d\/A3\d{4},\d,\d\/C1TRP,/.test(text)) {
      reportTime = this.decodeC1Trp(decodeResult, text);
    }

    const points = decodeResult.raw.weather_observations ?? [];
    if (points.length === 0) {
      return this.failUnknown(decodeResult, text, options);
    }
    summarize(decodeResult, points, reportTime);
    this.setDecodeLevel(decodeResult, true);
    return decodeResult;
  }

  /** Returns the report's time, if it has one. */
  private decodeTrp(
    decodeResult: DecodeResult,
    text: string,
  ): number | undefined {
    const nl = text.includes('\r\n') ? '\r\n' : '\n';
    const lines = splitLines(text).filter((l) => l.trim() !== '');
    const head = lines[0].trim().split(/\s+/);
    if (/^\d{6}$/.test(head[1] ?? '')) {
      // TRP HHMMSS lat lon FL weight TAS ...
      const obs = this.narrowPoint(lines[0].slice(4), lines[1], 6);
      if (obs) {
        ResultFormatter.weatherObservation(decodeResult, obs.observation);
        ResultFormatter.unknownArr(decodeResult, obs.unknown, ' ');
        for (const l of lines.slice(2))
          ResultFormatter.unknown(decodeResult, l, nl);
      }
      return undefined;
    }
    if (
      !/^[A-Z]{4}$/.test(head[1] ?? '') ||
      !/^[A-Z]{4}$/.test(head[2] ?? '')
    ) {
      return undefined;
    }
    ResultFormatter.departureAirport(decodeResult, head[1]);
    ResultFormatter.arrivalAirport(decodeResult, head[2]);
    let reportTime = hhmmss(head[head.length - 1]);
    if (reportTime !== undefined && head.length > 4) {
      ResultFormatter.unknownArr(decodeResult, head.slice(3, -1), ' ');
    } else {
      reportTime = undefined;
      ResultFormatter.unknownArr(decodeResult, head.slice(3), ' ');
    }

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      // /A1 HHMMSS lat lon FL weight TAS ... and a line with the temperature fifth, or (low
      // level reports) HHMMSS lat lon ... and a line with the temperature third
      const slash = line.match(/^(\/A\d+)?\s*(\d{6}\s.*)$/);
      if (slash) {
        const obs = this.narrowPoint(slash[2], lines[i + 1], slash[1] ? 4 : 2);
        if (obs) {
          ResultFormatter.weatherObservation(decodeResult, obs.observation);
          ResultFormatter.unknownArr(decodeResult, obs.unknown, ' ');
          i++;
          continue;
        }
      }
      const wide = line.match(WIDE_LINE);
      const pos = wide && position(Number(wide[1]), Number(wide[2]));
      if (wide && pos && plausibleTemperature(Number(wide[10]))) {
        const wind = trpWind(wide[7], wide[8]);
        ResultFormatter.weatherObservation(decodeResult, {
          ...pos,
          altitude: Number(wide[3]),
          temperature: Number(wide[10]),
          trueAirspeed: Number(wide[5]),
          ...(wind ?? {}),
        });
        ResultFormatter.unknown(
          decodeResult,
          `${wide[4]} ${wide[6]}${wind ? '' : ` ${wide[7]} ${wide[8]}`} ${wide[9]}${wide[11]}`,
          nl,
        );
        continue;
      }
      ResultFormatter.unknown(decodeResult, line, nl);
    }
    return reportTime;
  }

  /**
   * `HHMMSS lat lon FL weight TAS ...` and the next line, whose value at `tempIndex` is the
   * static air temperature.
   */
  private narrowPoint(
    line: string,
    next: string | undefined,
    tempIndex: number,
  ): { observation: WeatherObservation; unknown: string[] } | undefined {
    // HHMMSS lat lon FL weight TAS, the TAS sometimes run into the next value
    const m = line
      .trim()
      .match(
        /^(\d{6})\s+(-?\d{1,2}\.\d+)\s+(-?\d{1,3}\.\d+)\s+(\d{1,3})\s+(\d+\.\d)\s+(\d{3})(.*)$/,
      );
    const time = m ? hhmmss(m[1]) : undefined;
    const pos = m ? position(Number(m[2]), Number(m[3])) : undefined;
    const others = next?.trim().split(/\s+/) ?? [];
    // a missing column shifts the others, so the value must also be a plausible temperature
    const temp = temperature(others[tempIndex]);
    if (!m || time === undefined || !pos || temp === undefined) {
      return undefined;
    }
    // the values after the time, on both lines: the eighth and ninth are the wind
    const rest = m[7].trim() === '' ? [] : m[7].trim().split(/\s+/);
    const values = [m[2], m[3], m[4], m[5], m[6], ...rest, ...others];
    const tempAt = 5 + rest.length + tempIndex;
    const wind = trpWind(values[7], values[8]);
    const unknown = values
      .map((v, i) => ({ v, i }))
      .filter(
        ({ i }) => i > 4 && i !== tempAt && !(wind && (i === 7 || i === 8)),
      )
      .map(({ v }) => v);
    return {
      observation: {
        ...pos,
        time,
        altitude: Number(m[4]) * 100,
        temperature: temp,
        trueAirspeed: Number(m[6]),
        ...(wind ?? {}),
      },
      unknown: [m[5], ...unknown].filter((v) => v !== ''),
    };
  }

  /** `TRP#HHMMSS#lat#lon#FL#weight#TAS#...`, 21 values per point. */
  private decodeHashTrp(decodeResult: DecodeResult, text: string) {
    const values = text
      .split('#')
      .slice(1)
      .map((v) => v.trim());
    if (values[values.length - 1] === '') values.pop();
    const unknown: string[] = [];
    let i = 0;
    for (; i + 15 <= values.length; i += 21) {
      const v = values.slice(i, i + 21);
      const time = hhmmss(v[0]);
      const pos =
        /^-?\d{1,3}\.\d+$/.test(v[1]) && /^-?\d{1,3}\.\d+$/.test(v[2])
          ? position(Number(v[1]), Number(v[2]))
          : undefined;
      // zero padded: 009, -07
      const t = /^-?\d{1,3}$/.test(v[14]) ? Number(v[14]) || 0 : NaN;
      if (
        time === undefined ||
        !pos ||
        !/^\d{1,3}$/.test(v[3]) ||
        !/^\d{3}$/.test(v[5]) ||
        !plausibleTemperature(t)
      ) {
        break;
      }
      const wind = trpWind(v[8], v[9]);
      ResultFormatter.weatherObservation(decodeResult, {
        ...pos,
        time,
        altitude: Number(v[3]) * 100,
        temperature: t,
        trueAirspeed: Number(v[5]),
        ...(wind ?? {}),
      });
      unknown.push(
        ...v.filter(
          (_, j) =>
            j === 4 ||
            j === 6 ||
            j === 7 ||
            (j >= 10 && j !== 14) ||
            (!wind && (j === 8 || j === 9)),
        ),
      );
    }
    unknown.push(...values.slice(i));
    ResultFormatter.unknownArr(decodeResult, unknown, '#');
  }

  /** Returns the report's time, if it has one. */
  private decodeC1Trp(
    decodeResult: DecodeResult,
    text: string,
  ): number | undefined {
    const groups = text.split('/');
    // A38, A31938,1,1, C1TRP,HHMMSS,<origin>,<destination>,...
    const c1 = groups[2].split(',');
    const reportTime = hhmmss(c1[1] ?? '');
    if (reportTime === undefined) return undefined;
    const unknown: string[] = [groups[0], groups[1]];
    if (/^[A-Z]{4}$/.test(c1[2] ?? '') && /^[A-Z]{4}$/.test(c1[3] ?? '')) {
      // XXXX when not known
      if (c1[2] !== 'XXXX')
        ResultFormatter.departureAirport(decodeResult, c1[2]);
      if (c1[3] !== 'XXXX') ResultFormatter.arrivalAirport(decodeResult, c1[3]);
      if (c1[2] === 'XXXX') unknown.push(c1[2]);
      if (c1[3] === 'XXXX') unknown.push(c1[3]);
    } else {
      // United: C1TRP,HHMMSS,lat,lon,FL,... then C2 and C3, whose fifth value is the
      // temperature
      const pos = /^\d{3}$/.test(c1[4] ?? '')
        ? e4Position(c1[2], c1[3])
        : undefined;
      const c3 = groups
        .find((g) => g.startsWith('C3'))
        ?.slice(2)
        .split(',');
      const temp = temperature(c3?.[4]);
      if (pos && c3 && temp !== undefined) {
        ResultFormatter.weatherObservation(decodeResult, {
          ...pos,
          time: reportTime,
          altitude: Number(c1[4]) * 100,
          temperature: temp,
        });
        c3.splice(4, 1);
        unknown.push(
          c1.slice(5).join(','),
          ...groups.slice(3).filter((g) => !g.startsWith('C3') && g !== ''),
          `C3${c3.join(',')}`,
        );
      } else {
        unknown.push(groups.slice(2).join('/'));
      }
      ResultFormatter.unknownArr(decodeResult, unknown, '/');
      return reportTime;
    }
    unknown.push(c1.slice(4).join(','));

    // position groups: lat, lon (ten thousandths of a degree), FL, weight, TAS, ..., then as
    // many data groups ending with the temperature
    const positions: { obs: WeatherObservation; extra: string }[] = [];
    const data: string[][] = [];
    for (const g of groups.slice(3)) {
      if (g === '') continue;
      const body = g.slice(2).split(',');
      const pos =
        body.length === 7 && /^\d{3}$/.test(body[2])
          ? e4Position(body[0], body[1])
          : undefined;
      if (pos && data.length === 0) {
        const tas = /^\d{2,4}$/.test(body[4]);
        positions.push({
          obs: {
            ...pos,
            altitude: Number(body[2]) * 100,
            ...(tas ? { trueAirspeed: Number(body[4]) } : {}),
          },
          extra: [body[3], ...(tas ? [] : [body[4]]), body[5], body[6]].join(
            ',',
          ),
        });
      } else if (body.length === 6 && temperature(body[5]) !== undefined) {
        data.push(body);
      } else {
        unknown.push(g);
      }
    }
    positions.forEach((p, i) => {
      const d = data[i];
      ResultFormatter.weatherObservation(decodeResult, {
        ...p.obs,
        ...(d ? { temperature: temperature(d[5]) } : {}),
      });
      unknown.push(p.extra);
      if (d) unknown.push(d.slice(0, 5).join(','));
    });
    for (const d of data.slice(positions.length)) unknown.push(d.join(','));
    ResultFormatter.unknownArr(decodeResult, unknown, '/');
    return reportTime;
  }
}
