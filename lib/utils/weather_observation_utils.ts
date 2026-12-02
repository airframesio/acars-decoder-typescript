import { DecodeResult } from '../DecoderPluginInterface';
import { WeatherObservation } from '../types/weather_observation';
import { ResultFormatter } from './result_formatter';

/** Plausible static air temperatures, degrees C. */
export const MIN_TEMPERATURE = -90;
export const MAX_TEMPERATURE = 60;

export function plausibleTemperature(t: number): boolean {
  return t >= MIN_TEMPERATURE && t <= MAX_TEMPERATURE;
}

/** Splits a message into lines on CRLF, LF or a bare CR. */
export function splitLines(text: string): string[] {
  return text.split(/\r\n|\n|\r/);
}

/**
 * Sets the report's position and altitude from its last observation with a position, and its
 * time once: that observation's time when it has one, else the report's own time.
 */
export function summarize(
  decodeResult: DecodeResult,
  points: WeatherObservation[],
  reportTime?: number,
) {
  const last = [...points]
    .reverse()
    .find((p) => p.latitude !== undefined && p.longitude !== undefined);
  if (last) {
    ResultFormatter.position(decodeResult, {
      latitude: last.latitude!,
      longitude: last.longitude!,
    });
    ResultFormatter.altitude(decodeResult, last.altitude);
  }
  const time = last?.time ?? reportTime;
  if (time !== undefined) ResultFormatter.timestamp(decodeResult, time);
}
