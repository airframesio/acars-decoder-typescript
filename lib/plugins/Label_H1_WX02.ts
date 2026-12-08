import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { WeatherObservation } from '../types/weather_observation';
import { ResultFormatter } from '../utils/result_formatter';
import {
  plausibleTemperature,
  splitLines,
  summarize,
} from '../utils/weather_observation_utils';

// `WX02`, two letters not yet known (`EN`, `GN`), the day of the month, origin and destination.
const HEADER = /^\/?WX02([A-Z]{2})(\d{2})([A-Z]{4})([A-Z]{4})(.*)$/;

// One observation per line (a space in place of the line break when it follows the header):
// latitude and longitude in thousandths of a degree (blank signs and zeros when not known),
// HHMM, altitude in tens of feet, temperature in tenths of a degree (P/M, blank when not known),
// wind direction and speed (knots), then a digit and characters not yet known (`XXXX2400...`).
const LINE =
  /^ ?([NS ])(\d{5})([EW ])(\d{6})(\d{2})(\d{2})(\d{4})([PM ])(\d{3})(\d{3})(\d{3})(.*)$/;

/**
 * Airbus ACMS weather reports (`WX02`, the body of ACMS reports 281 and 286 on the A320 family,
 * sent by Delta, United, Turkish, Philippine and others), alone or behind the ACMS header
 * (`A321,044821,1,1,TB000000/REP286,00,00,4//WX02EN01KFLLKLAX`, read through
 * label-h1-airbus-acms). Report 281 carries one observation, report 286 several, a minute apart.
 */
export class Label_H1_WX02 extends DecoderPlugin {
  name = 'label-h1-wx02';

  qualifiers() {
    return {
      labels: ['H1'],
      preambles: ['/WX02', 'WX02'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Weather Report');
    const lines = splitLines(message.text);
    const header = lines[0].match(HEADER);
    if (!header) return this.failUnknown(decodeResult, message.text, options);

    const day = Number(header[2]);
    ResultFormatter.departureAirport(decodeResult, header[3]);
    ResultFormatter.arrivalAirport(decodeResult, header[4]);
    const unknown: string[] = [header[1]];
    const body = header[5] ? [header[5], ...lines.slice(1)] : lines.slice(1);
    for (const line of body) {
      if (line.trim() === '') continue;
      const obs = this.observation(
        line,
        day >= 1 && day <= 31 ? day : undefined,
      );
      if (!obs) {
        unknown.push(line.trim());
        continue;
      }
      ResultFormatter.weatherObservation(decodeResult, obs.observation);
      unknown.push(obs.unknown);
    }
    const points = decodeResult.raw.weather_observations ?? [];
    if (points.length === 0) {
      return this.failUnknown(decodeResult, message.text, options);
    }
    ResultFormatter.unknownArr(decodeResult, unknown);
    summarize(decodeResult, points);
    this.setDecodeLevel(decodeResult, true);
    return decodeResult;
  }

  private observation(
    line: string,
    day: number | undefined,
  ): { observation: WeatherObservation; unknown: string } | undefined {
    const m = line.match(LINE);
    if (!m || Number(m[5]) > 23 || Number(m[6]) > 59) return undefined;
    const obs: WeatherObservation = { altitude: Number(m[7]) * 10 };
    if (m[1] !== ' ' && m[3] !== ' ') {
      const lat = Number(m[2]) / 1000;
      const lon = Number(m[4]) / 1000;
      if (lat > 90 || lon > 180) return undefined;
      obs.latitude = m[1] === 'S' ? -lat : lat;
      obs.longitude = m[3] === 'W' ? -lon : lon;
    }
    if (day !== undefined) obs.day = day;
    obs.time = Number(m[5]) * 3600 + Number(m[6]) * 60;
    // values that are not plausible stay in remaining
    const unread: string[] = [];
    if (m[8] !== ' ') {
      const t = (m[8] === 'M' ? -Number(m[9]) : Number(m[9])) / 10 || 0;
      if (plausibleTemperature(t)) obs.temperature = t;
      else unread.push(`${m[8]}${m[9]}`);
    } else if (m[9] !== '000') {
      unread.push(m[9]);
    }
    // 360 is north
    if (Number(m[10]) <= 360) {
      obs.windDirection = Number(m[10]);
      obs.windSpeed = Number(m[11]);
    } else {
      unread.push(`${m[10]}${m[11]}`);
    }
    unread.push(m[12].trim());
    return { observation: obs, unknown: unread.join(' ') };
  }
}
