import { DateTimeUtils } from '../DateTimeUtils';
import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import {
  isClock,
  isValidPosition,
  signedTemperature,
} from '../utils/report_checks';
import { ResultFormatter } from '../utils/result_formatter';

// China Eastern label 11 position report, tagged comma fields:
//
//   POS CAS 274,LAT N 26.893,LON E121.157,ALT 32148,FOB 016839,UTC 055809,PD -139.8,WD -105,WS 073,TAT -36
//
// calibrated airspeed (kt), latitude and longitude in decimal degrees,
// altitude (ft), fuel on board, UTC time, PD (not decoded yet), wind
// direction in signed degrees (-105 is 255), wind speed (kt) and total air
// temperature (C).
const LAT = /^[NS]/;

export class Label_11_POS extends DecoderPlugin {
  name = 'label-11-pos';

  qualifiers() {
    return {
      labels: ['11'],
      preambles: ['POS CAS'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Position Report');
    const tags = new Map<string, string>();
    for (const field of message.text.trim().replace(/^POS /, '').split(',')) {
      const m = /^([A-Z]{2,3}) (.*)$/.exec(field.trim());
      if (!m || tags.has(m[1])) {
        return this.failUnknown(decodeResult, message.text, options);
      }
      tags.set(m[1], m[2].trim());
    }
    const coord = (value: string | undefined, hemis: RegExp) => {
      const m = /^([NSEW])\s*(\d{1,3}\.\d+)$/.exec(value ?? '');
      if (!m || !hemis.test(m[1])) return NaN;
      return (m[1] === 'S' || m[1] === 'W' ? -1 : 1) * Number(m[2]);
    };
    const latitude = coord(tags.get('LAT'), LAT);
    const longitude = coord(tags.get('LON'), /^[EW]/);
    const utc = tags.get('UTC') ?? '';
    if (
      !isValidPosition(latitude, longitude) ||
      !/^\d{6}$/.test(utc) ||
      !isClock(utc)
    ) {
      return this.failUnknown(decodeResult, message.text, options);
    }
    ResultFormatter.timestamp(
      decodeResult,
      DateTimeUtils.convertHHMMSSToTod(utc),
    );
    ResultFormatter.position(decodeResult, { latitude, longitude });
    tags.delete('LAT');
    tags.delete('LON');
    tags.delete('UTC');

    const int = (key: string) => {
      const v = tags.get(key);
      return v !== undefined && /^-?\d{1,6}$/.test(v) ? Number(v) : NaN;
    };
    const take = (key: string, ok: boolean, apply: () => void) => {
      if (tags.has(key) && ok) {
        apply();
        tags.delete(key);
      }
    };
    const cas = int('CAS');
    // CAS is calibrated airspeed, not indicated.
    take('CAS', cas >= 0 && cas < 1000, () =>
      ResultFormatter.raw(
        decodeResult,
        'calibrated_airspeed',
        'CAS',
        'Calibrated Airspeed',
        `${cas} knots`,
        cas,
      ),
    );
    const alt = int('ALT');
    take('ALT', !Number.isNaN(alt), () =>
      ResultFormatter.altitude(decodeResult, alt),
    );
    const fob = int('FOB');
    take('FOB', fob >= 0, () => ResultFormatter.currentFuel(decodeResult, fob));
    const wd = int('WD');
    const ws = int('WS');
    if (wd >= -180 && wd <= 360 && ws >= 0 && ws < 300) {
      ResultFormatter.wind(decodeResult, (wd + 360) % 360, ws);
      tags.delete('WD');
      tags.delete('WS');
    }
    const tat = signedTemperature(tags.get('TAT') ?? '');
    take('TAT', !Number.isNaN(tat), () =>
      ResultFormatter.totalAirTemp(decodeResult, String(tat)),
    );
    for (const [key, value] of tags) {
      ResultFormatter.unknown(decodeResult, `${key} ${value}`);
    }
    this.setDecodeLevel(decodeResult, true);
    return decodeResult;
  }
}
