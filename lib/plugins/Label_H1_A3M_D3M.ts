import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { WeatherObservation } from '../types/weather_observation';
import { ResultFormatter } from '../utils/result_formatter';
import { summarize } from './Label_H1_AMDAR';

// A3M (climb) or D3M (descent), a digit and two more digits not yet known, HHMM on some, then
// origin and destination: IATA codes padded with a space, or ICAO codes.
const HEADER =
  /^([AD])3M(\d)(\d{2})(\d{4})?([A-Z]{3} |[A-Z]{4})([A-Z]{3} |[A-Z]{4})/;

// One observation, 30 seconds apart: position ddmmm/dddmmm (degrees, minutes and tenths; not on
// every observation), HHMM (on some), altitude in tens of feet, temperature (P/M), wind direction,
// wind speed (knots), then a letter (G or B) and four digits not yet known.
const GROUP =
  /(?:([NS])(\d{2})(\d{3})([EW])(\d{3})(\d{3}))?(\d{4})?(\d{4})([PM])(\d{3})(\d{3})(\d{3})([A-Z]\d{4})/y;

/**
 * Climb (`A3M`) and descent (`D3M`) weather reports on H1, sent by American (IATA airports,
 * lines wrapped at 69 characters) and Alaska (ICAO airports).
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
      preambles: ['A3M', 'D3M'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const text = message.text.replace(/\r?\n/g, '');
    const header = text.match(HEADER);
    const decodeResult = this.initResult(
      message,
      header?.[1] === 'D' ? 'Descent Weather Report' : 'Climb Weather Report',
    );
    if (!header) {
      return this.failUnknown(decodeResult, message.text, options);
    }

    const icao = header[5].length === 4 && header[5].trim().length === 4;
    const type = icao ? 'ICAO' : 'IATA';
    ResultFormatter.departureAirport(decodeResult, header[5].trim(), type);
    ResultFormatter.arrivalAirport(decodeResult, header[6].trim(), type);
    if (header[4]) {
      const hh = Number(header[4].slice(0, 2));
      const mm = Number(header[4].slice(2, 4));
      if (hh <= 23 && mm <= 59) {
        ResultFormatter.timestamp(decodeResult, hh * 3600 + mm * 60);
      } else {
        ResultFormatter.unknown(decodeResult, header[4]);
      }
    }
    ResultFormatter.unknown(decodeResult, `${header[2]}${header[3]}`);

    const divisor = icao ? 1 : 10;
    const unknown: string[] = [];
    GROUP.lastIndex = header[0].length;
    let end = header[0].length;
    let m: RegExpExecArray | null;
    while ((m = GROUP.exec(text)) !== null) {
      end = GROUP.lastIndex;
      let position: { latitude: number; longitude: number } | undefined;
      if (m[1] && Number(m[3]) < 600 && Number(m[6]) < 600) {
        const lat = Number(m[2]) + Number(m[3]) / 600;
        const lon = Number(m[5]) + Number(m[6]) / 600;
        if (lat <= 90 && lon <= 180) {
          position = {
            latitude: round(m[1] === 'S' ? -lat : lat),
            longitude: round(m[4] === 'W' ? -lon : lon),
          };
        }
      }
      let time: number | undefined;
      if (
        m[7] &&
        Number(m[7].slice(0, 2)) <= 23 &&
        Number(m[7].slice(2, 4)) <= 59
      ) {
        time = Number(m[7].slice(0, 2)) * 3600 + Number(m[7].slice(2, 4)) * 60;
      }
      const obs: WeatherObservation = {
        ...position,
        ...(time === undefined ? {} : { time }),
        altitude: Number(m[8]) * 10,
        temperature: ((m[9] === 'M' ? -1 : 1) * Number(m[10])) / divisor || 0,
        ...(Number(m[11]) <= 360
          ? { windDirection: Number(m[11]), windSpeed: Number(m[12]) }
          : {}),
      };
      ResultFormatter.weatherObservation(decodeResult, obs);
      unknown.push(m[13]);
    }
    const points = decodeResult.raw.weather_observations ?? [];
    if (points.length === 0) {
      decodeResult.remaining.text = undefined;
      return this.failUnknown(decodeResult, message.text, options);
    }
    ResultFormatter.unknownArr(decodeResult, unknown);
    // the end of the report: A2011, -0016 and similar
    const trailer = text.slice(end);
    if (trailer) ResultFormatter.unknown(decodeResult, trailer);

    summarize(decodeResult, points);
    this.setDecodeLevel(decodeResult, true);
    return decodeResult;
  }
}

function round(v: number): number {
  return Math.round(v * 1e5) / 1e5;
}
