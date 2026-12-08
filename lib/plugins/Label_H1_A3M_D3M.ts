import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { WeatherObservation } from '../types/weather_observation';
import { ResultFormatter } from '../utils/result_formatter';
import {
  plausibleTemperature,
  summarize,
} from '../utils/weather_observation_utils';

// A3M (climb), D3M (descent) or A3B (climb from the runway), a digit and the day of the
// month, HHMM on some, then origin and destination: IATA codes (each followed by a space, though
// the last space is sometimes left out) or ICAO codes.
const HEADER =
  /^([AD])3([MB])(\d)(\d{2})(\d{4})?(?:([A-Z]{3}) ([A-Z]{3}) ?|([A-Z]{4})([A-Z]{4}))/;

// One observation, 30 seconds apart: position ddmmm/dddmmm (degrees, minutes and tenths; not on
// every observation), HHMM (on some), altitude in tens of feet, temperature (P/M), wind direction,
// wind speed (knots), then a letter (G or B) and four digits not yet known. Built per message:
// a sticky regex keeps its position between calls.
const GROUP_SOURCE =
  '(?:([NS])(\\d{2})(\\d{3})([EW])(\\d{3})(\\d{3}))?(\\d{4})?(\\d{4})([PM])(\\d{3})(\\d{3})(\\d{3})([A-Z]\\d{4})';

// A3B (Alaska): the first observation has a position, DDHHMM and no wind; the altitude may be
// negative (`-042`, tens of feet: pressure altitude under a high QNH). Groups: 1-6 position,
// 7 day, 8 time (HHMM), 9 altitude, 10 sign, 11 temperature, 12 wind direction, 13 wind speed,
// 14 letter, 15 the four digits after it.
const GROUP_B_SOURCE =
  '(?:([NS])(\\d{2})(\\d{3})([EW])(\\d{3})(\\d{3}))?(?:(\\d{2})(\\d{4}))?(-\\d{3}|\\d{4})([PM])(\\d{3})(?:(\\d{3})(\\d{3})([A-Z]))?(\\d{4})\\s*';

/**
 * Climb (`A3M`) and descent (`D3M`) weather reports on H1, sent by American (IATA airports,
 * lines wrapped at 69 characters) and Alaska (ICAO airports), and Alaska's `A3B` climb reports,
 * which start on the runway.
 *
 * The temperature is in tenths of a degree when the airports are IATA codes and in whole degrees
 * when they are ICAO codes: across the sample the temperature falls 18.8 units per 1,000 feet of
 * climb in the first and 2.0 in the second, against the standard 1.98 degrees.
 */
export class Label_H1_A3M_D3M extends DecoderPlugin {
  name = 'label-h1-a3m-d3m';

  qualifiers() {
    return {
      labels: ['H1'],
      preambles: ['A3M', 'D3M', 'A3B'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const text = message.text.replace(/\r\n|\n|\r/g, '');
    const header = text.match(HEADER);
    const decodeResult = this.initResult(
      message,
      header?.[1] === 'D' ? 'Descent Weather Report' : 'Climb Weather Report',
    );
    if (!header) {
      return this.failUnknown(decodeResult, message.text, options);
    }

    const takeoff = header[2] === 'B';
    const icao = header[8] !== undefined;
    const type = icao ? 'ICAO' : 'IATA';
    ResultFormatter.departureAirport(
      decodeResult,
      header[6] ?? header[8],
      type,
    );
    ResultFormatter.arrivalAirport(decodeResult, header[7] ?? header[9], type);
    const unknown: string[] = [`${header[3]}${header[4]}`];
    let reportTime: number | undefined;
    if (header[5]) {
      reportTime = clock(header[5]);
      if (reportTime === undefined) unknown.push(header[5]);
    }

    // Temperatures are tenths of a degree with IATA airports and whole degrees with ICAO
    // airports. Measured on the sample's two senders, American (IATA, 18.8 units per 1,000 feet
    // of climb) and Alaska (ICAO, 2.0 per 1,000 feet), against the standard lapse rate of 1.98
    // degrees. Check a new sender's lapse rate before it inherits this rule: whole degrees read
    // as tenths still look like a temperature.
    const divisor = icao ? 1 : 10;
    const group = new RegExp(takeoff ? GROUP_B_SOURCE : GROUP_SOURCE, 'y');
    group.lastIndex = header[0].length;
    let end = header[0].length;
    let m: RegExpExecArray | null;
    while ((m = group.exec(text)) !== null) {
      end = group.lastIndex;
      const obs: WeatherObservation = { altitude: Number(m[8]) * 10 };
      if (m[1]) {
        const lat = Number(m[2]) + Number(m[3]) / 600;
        const lon = Number(m[5]) + Number(m[6]) / 600;
        if (
          Number(m[3]) < 600 &&
          Number(m[6]) < 600 &&
          lat <= 90 &&
          lon <= 180
        ) {
          obs.latitude = round(m[1] === 'S' ? -lat : lat);
          obs.longitude = round(m[4] === 'W' ? -lon : lon);
        } else {
          unknown.push(m.slice(1, 7).join(''));
        }
      }
      // A3B: DDHHMM in groups 7 (day) and 8 (time), so the rest is one group later
      const t = takeoff ? m[8] : m[7];
      if (takeoff) obs.altitude = Number(m[9]) * 10 || 0;
      if (t) {
        const time = clock(t);
        if (time === undefined) unknown.push(takeoff ? `${m[7]}${t}` : t);
        else {
          if (takeoff && Number(m[7]) >= 1 && Number(m[7]) <= 31) {
            obs.day = Number(m[7]);
          } else if (takeoff) {
            unknown.push(m[7]);
          }
          obs.time = time;
        }
      }
      const [sign, value, dir, speed, tailer] = takeoff
        ? [m[10], m[11], m[12], m[13], `${m[14] ?? ''}${m[15]}`]
        : [m[9], m[10], m[11], m[12], m[13]];
      const temperature = this.temperature(sign, Number(value), divisor);
      if (temperature === undefined) unknown.push(`${sign}${value}`);
      else obs.temperature = temperature;
      // 360 is north; 999 and the like mean no wind
      if (dir !== undefined && Number(dir) <= 360) {
        obs.windDirection = Number(dir);
        obs.windSpeed = Number(speed);
      } else if (dir !== undefined) {
        unknown.push(`${dir}${speed}`);
      }
      ResultFormatter.weatherObservation(decodeResult, obs);
      unknown.push(tailer);
    }
    const points = decodeResult.raw.weather_observations ?? [];
    if (points.length === 0) {
      return this.failUnknown(decodeResult, message.text, options);
    }
    ResultFormatter.unknownArr(decodeResult, unknown);
    // the end of the report: A2011, -0016 and similar
    const trailer = text.slice(end).trim();
    if (trailer) ResultFormatter.unknown(decodeResult, trailer);

    summarize(decodeResult, points, reportTime);
    this.setDecodeLevel(decodeResult, true);
    return decodeResult;
  }

  /** Degrees C, trying the other scale when the expected one is not a plausible temperature. */
  private temperature(
    sign: string,
    value: number,
    divisor: number,
  ): number | undefined {
    const signed = sign === 'M' ? -value : value;
    for (const d of [divisor, divisor === 1 ? 10 : 1]) {
      const t = signed / d || 0;
      if (plausibleTemperature(t)) return t;
    }
    return undefined;
  }
}

function clock(hhmm: string): number | undefined {
  const hh = Number(hhmm.slice(0, 2));
  const mm = Number(hhmm.slice(2, 4));
  return hh <= 23 && mm <= 59 ? hh * 3600 + mm * 60 : undefined;
}

function round(v: number): number {
  return Math.round(v * 1e5) / 1e5;
}
