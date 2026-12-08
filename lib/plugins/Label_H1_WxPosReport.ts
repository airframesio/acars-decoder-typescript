import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { WeatherObservation } from '../types/weather_observation';
import { ResultFormatter } from '../utils/result_formatter';
import {
  plausibleTemperature,
  summarize,
} from '../utils/weather_observation_utils';

const TAIL = /\bAID:\s*\.?([A-Z0-9]{1,2}-?[A-Z0-9]{2,5})\b/;
const GMT = /\bGMT:\s*(\d{2}):?(\d{2})(?::?(\d{2}))?\b/;
const SAT = /\bSAT:\s*([-+]?\d{1,2}(?:\.\d)?)(?![\d.])/;
const ALT = /\bALT:\s*(-?\d{1,5})\b/;

/**
 * Sun Country weather and position reports on H1 (`WEATHER/POSITION REPORT` with `AID:`,
 * `GMT:`, `TAT:`, `SAT:`, `ALT:` and `MACH:` fields): one observation with the time, pressure
 * altitude and static air temperature. Fields are read by name wherever they are; the others
 * stay in remaining.
 */
export class Label_H1_WxPosReport extends DecoderPlugin {
  name = 'label-h1-wx-pos-report';

  qualifiers() {
    return {
      labels: ['H1'],
      preambles: ['WEATHER/POSITION REPORT'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Weather/Position Report');
    let rest = message.text.substring('WEATHER/POSITION REPORT'.length);
    const sat = rest.match(SAT);
    const alt = rest.match(ALT);
    const temperature = sat ? Number(sat[1]) || 0 : NaN;
    if (!sat || !alt || !plausibleTemperature(temperature)) {
      return this.failUnknown(decodeResult, message.text, options);
    }
    const obs: WeatherObservation = {
      altitude: Number(alt[1]) || 0,
      temperature,
    };
    const gmt = rest.match(GMT);
    if (
      gmt &&
      Number(gmt[1]) <= 23 &&
      Number(gmt[2]) <= 59 &&
      Number(gmt[3] ?? 0) <= 59
    ) {
      obs.time =
        Number(gmt[1]) * 3600 + Number(gmt[2]) * 60 + Number(gmt[3] ?? 0);
      rest = rest.replace(gmt[0], '');
    }
    const tail = rest.match(TAIL);
    if (tail) {
      ResultFormatter.tail(decodeResult, tail[1]);
      rest = rest.replace(tail[0], '');
    }
    rest = rest.replace(sat[0], '').replace(alt[0], '');
    ResultFormatter.weatherObservation(decodeResult, obs);
    const left = rest.replace(/\s+/g, ' ').trim();
    if (left) ResultFormatter.unknown(decodeResult, left);
    summarize(decodeResult, [obs], obs.time);
    this.setDecodeLevel(decodeResult, true);
    return decodeResult;
  }
}
