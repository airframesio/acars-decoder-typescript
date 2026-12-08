import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { isDayMonth } from '../utils/report_checks';
import { ResultFormatter } from '../utils/result_formatter';
import {
  plausibleTemperature,
  summarize,
} from '../utils/weather_observation_utils';

// PO6, ten digits and a number not yet known, origin, destination, DDMM (day, month) and HHMM,
// four characters not yet known, TAT and SAT (degrees C), altitude (feet) run into the Mach
// number, gross weight (kg), characters not yet known, the flight phase between two digits
// (`1CLMB7`), five numbers not yet known, the position (degrees and minutes) and what follows.
const REPORT =
  /^PO6(\d{10})\s*(\d{1,4})([A-Z]{4})([A-Z]{4})(\d{2})(\d{2})(\d{2})(\d{2})([ \d]{4})\s*(-?\d{1,2}\.\d)\s*(-?\d{1,2}\.\d)\s*(\d{1,5})([01]\.\d{3})\s*(\d{1,6})(.*?)\d([A-Z]{3,4})\d(.*?)([NS])\s*(\d{1,2})(\d{2}\.\d)([EW])\s*(\d{1,3})(\d{2}\.\d)(.*)$/;

const PHASES: Record<string, string> = {
  CLMB: 'Climb',
  CRZ: 'Cruise',
  CRUZ: 'Cruise',
  DES: 'Descent',
  DESC: 'Descent',
};

/**
 * Qantas Boeing 737 position and weather reports on H1 (`PO6`): one observation with the
 * position, time, altitude, static air temperature and flight phase. The trailing numbers
 * (fuel, and three that may be a wind or a track) are left undecoded.
 */
export class Label_H1_PO6 extends DecoderPlugin {
  name = 'label-h1-po6';

  qualifiers() {
    return {
      labels: ['H1'],
      preambles: ['PO6'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Position Weather Report');
    const text = message.text.replace(/\r\n|\n|\r/g, '').trimEnd();
    const m = text.match(REPORT);
    const day = m ? Number(m[5]) : 0;
    const month = m ? Number(m[6]) : 0;
    const hh = m ? Number(m[7]) : 99;
    const mm = m ? Number(m[8]) : 99;
    const sat = m ? Number(m[11]) || 0 : NaN;
    if (
      !m ||
      !isDayMonth(day, month) ||
      hh > 23 ||
      mm > 59 ||
      !plausibleTemperature(sat) ||
      Number(m[20]) >= 60 ||
      Number(m[23]) >= 60
    ) {
      return this.failUnknown(decodeResult, message.text, options);
    }
    const lat = Number(m[19]) + Number(m[20]) / 60;
    const lon = Number(m[22]) + Number(m[23]) / 60;
    if (lat > 90 || lon > 180) {
      return this.failUnknown(decodeResult, message.text, options);
    }
    ResultFormatter.departureAirport(decodeResult, m[3]);
    ResultFormatter.arrivalAirport(decodeResult, m[4]);
    ResultFormatter.day(decodeResult, day);
    ResultFormatter.month(decodeResult, month);
    const time = hh * 3600 + mm * 60;
    ResultFormatter.weatherObservation(decodeResult, {
      latitude: round(m[18] === 'S' ? -lat : lat),
      longitude: round(m[21] === 'W' ? -lon : lon),
      day,
      time,
      altitude: Number(m[12]),
      temperature: sat,
      phase: PHASES[m[16]] ?? m[16],
    });
    ResultFormatter.unknownArr(
      decodeResult,
      [
        m[1],
        m[2],
        m[9].trim(),
        m[10],
        m[13],
        m[14],
        m[15].trim(),
        m[17].trim(),
        m[24].trim(),
      ].filter((v) => v !== ''),
    );
    summarize(decodeResult, decodeResult.raw.weather_observations!);
    this.setDecodeLevel(decodeResult, true);
    return decodeResult;
  }
}

function round(v: number): number {
  return Math.round(v * 1e5) / 1e5;
}
